import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseNaturalFoodDescription } from "../natural-food-parser.mjs";
import { SEED_FOOD_CATALOG } from "../seed-food-catalog.mjs";
import { calculateNaturalFoodNutrition } from "../natural-food-nutrition.mjs";
import { createMealNutritionCalculation, attachMealNutritionCalculation } from "../meal-nutrition-integration.mjs";
import {
  STANDARD_HOUSEHOLD_MEASURES, householdMeasuresFor, resolveHouseholdQuantity,
  createPersonalHouseholdEquivalence
} from "../household-measures.mjs";

// Equivalencias estándar declaradas aproximadas y editables, con rango.
for (const measure of STANDARD_HOUSEHOLD_MEASURES) {
  assert.equal(measure.approximate, true);
  assert.match(measure.source, /aproximada/);
  assert.ok(measure.gramsPerUnit > 0);
  assert.ok(measure.gramsRangePerUnit[0] <= measure.gramsPerUnit);
  assert.ok(measure.gramsRangePerUnit[1] >= measure.gramsPerUnit);
}
assert.equal(resolveHouseholdQuantity({ foodId: "egg", foodName: "Huevo", quantity: 2, unit: "pieza" }).grams, 100);
assert.equal(resolveHouseholdQuantity({ foodId: "sausage", foodName: "Salchicha", quantity: 1, unit: "pieza" }).grams, 45);
const tomatoSlices = resolveHouseholdQuantity({ foodId: "tomato", foodName: "Jitomate", quantity: 2, unit: "rebanada" });
assert.equal(tomatoSlices.grams, 54); // rebanada ≈27 g: pieza ~120 g entre 4–5
assert.deepEqual(tomatoSlices.gramsRange, [48, 60]);
assert.equal(tomatoSlices.label, "2 rebanadas ≈ 54 g aprox.");
assert.ok(householdMeasuresFor({ seedFoodId: "seed-tortilla-maiz" }).some(m => m.unit === "pieza" && m.gramsPerUnit === 30));
assert.ok(householdMeasuresFor({ seedFoodId: "seed-pan-blanco" }).some(m => m.unit === "rebanada"));
// Sin identidad/semilla no se adivina por nombre suelto.
assert.equal(resolveHouseholdQuantity({ foodName: "Huevo", quantity: 2, unit: "pieza" }).ok, false);

// Parser: medida casera explícita; gramos explícitos mandan.
const parsed = parseNaturalFoodDescription("omelette de dos huevos, una salchicha, 30 g de quesillo y 2 rebanadas de jitomate");
const items = parsed.items.filter(item => item.id !== "beverage");
assert.deepEqual(items.map(i => [i.id, i.quantity, i.unit]), [
  ["egg", 2, "pieza"], ["sausage", 1, "pieza"], ["quesillo", 30, "g"], ["tomato", 2, "rebanada"]
]);
assert.equal(parseNaturalFoodDescription("media salchicha").items[0].quantity, 0.5);
assert.equal(parseNaturalFoodDescription("jitomate: 3 rebanadas").items[0].unit, "rebanada");
assert.equal(parseNaturalFoodDescription("una cucharada de aceite").items[0].unit, "cucharada");
assert.equal(parseNaturalFoodDescription("omelette sin salchicha, dos huevos").items.some(i => i.id === "sausage"), false);

// Omelette completo SIN pedir gramos: cantidad casera + semilla calcula
// kcal/proteína/carbohidratos/grasa aproximados y marcados como tales.
const choices = ["seed-egg-cooked", "seed-sausage-turkey", "seed-quesillo", "seed-tomato-raw"];
const nutrition = calculateNaturalFoodNutrition({
  catalog: SEED_FOOD_CATALOG,
  ingredients: items.map((item, index) => ({
    foodId: choices[index], identityFoodId: item.id, foodName: item.name,
    quantity: item.quantity, unit: item.unit, grams: item.grams
  }))
});
assert.equal(nutrition.status, "calculated");
assert.equal(nutrition.approximate, true);
assert.deepEqual(nutrition.items.map(i => i.grams), [100, 45, 30, 54]);
assert.equal(nutrition.totals.calories, 348.92);
assert.equal(nutrition.items[0].quantityLabel, "2 piezas ≈ 100 g aprox.");
assert.equal(nutrition.items[3].approximate, true);
assert.equal(nutrition.items[2].approximate, false); // quesillo en gramos explícitos

// Snapshot conserva cantidad, equivalencia y marca de aproximado.
const description = "omelette de dos huevos, una salchicha, 30 g de quesillo y 2 rebanadas de jitomate";
const calculation = createMealNutritionCalculation({ profileId: "perfil-a", description, nutrition });
assert.equal(calculation.approximate, true);
assert.equal(calculation.items[1].quantity, 1);
assert.equal(calculation.items[1].gramsPerUnit, 45);
assert.deepEqual(calculation.items[3].gramsRange, [48, 60]);
const meal = attachMealNutritionCalculation({ food: description }, calculation, { profileId: "perfil-a", description });
assert.equal(meal.nutritionCalculation.approximate, true);

// Equivalencia personal gana a la estándar; la de otro perfil no se aplica.
const personal = createPersonalHouseholdEquivalence({
  profileId: "perfil-a", foodId: "sausage", foodName: "Salchicha", unit: "pieza", gramsPerUnit: 55, brand: "Marca X"
});
assert.equal(personal.ok, true);
const personalRecord = { id: "eq-1", kind: "equivalenciasAlimentos", profileId: "perfil-a", data: personal.value };
const own = resolveHouseholdQuantity({
  foodId: "sausage", foodName: "Salchicha", quantity: 2, unit: "pieza",
  equivalences: [personalRecord], profileId: "perfil-a", brand: "Marca X"
});
assert.equal(own.grams, 110);
assert.equal(own.method, "user-confirmed");
assert.equal(own.approximate, false);
const otherProfile = resolveHouseholdQuantity({
  foodId: "sausage", foodName: "Salchicha", quantity: 2, unit: "pieza",
  equivalences: [personalRecord], profileId: "perfil-b", brand: "Marca X"
});
// La equivalencia de una marca no se aplica a otra marca ni sin marca.
for (const brand of ["Otra marca", ""]) {
  const wrongBrand = resolveHouseholdQuantity({
    foodId: "sausage", foodName: "Salchicha", quantity: 2, unit: "pieza",
    equivalences: [personalRecord], profileId: "perfil-a", brand
  });
  assert.equal(wrongBrand.grams, 90, `marca «${brand}» usa la estándar, no la de Marca X`);
}
assert.equal(otherProfile.grams, 90); // estándar 45 g, no la ajena de 55 g
assert.equal(otherProfile.approximate, true);

// UI: selector de medida casera, gramos opcionales y memoria de equivalencia.
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
assert.match(app, /natural-food-measure-unit/);
assert.match(app, /Medida casera/);
assert.match(app, /No necesitas gramos/);
assert.match(app, /Recordar mi equivalencia si ajusto los gramos/);
assert.match(app, /aproximado, con medidas caseras estándar/);
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
assert.ok(sw.includes("/household-measures.mjs"), "precache offline incluye medidas caseras");

console.log("NIÚMI household measures: PASS");
