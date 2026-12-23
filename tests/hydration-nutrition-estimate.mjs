import assert from "node:assert/strict";
import { attachHydrationNutritionEstimate } from "../hydration-nutrition-estimate.mjs";

const sugar = attachHydrationNutritionEstimate({ sweetening: "Con azúcar", sweetenerGrams: "18", amount: "350" });
assert.equal(sugar.nutritionEstimate.status, "calculated");
assert.equal(sugar.nutritionEstimate.calories, 72);
assert.equal(sugar.nutritionEstimate.carbs, 18);
assert.equal(sugar.nutritionEstimate.protein, 0);
assert.equal(sugar.nutritionEstimate.fat, 0);
assert.equal(sugar.amount, "350");

const comma = attachHydrationNutritionEstimate({ sweetening: "Con azúcar", sweetenerGrams: "1.5" });
assert.equal(comma.nutritionEstimate.calories, 6);

const zeroSugar = attachHydrationNutritionEstimate({ sweetening: "Con azúcar", sweetenerGrams: "0" });
assert.equal(zeroSugar.nutritionEstimate.calories, 0);

for (const sweetening of ["Sin endulzar", "Con miel", "Con edulcorante", "No sé / no recuerdo", "No aplica"]) {
  const result = attachHydrationNutritionEstimate({ sweetening, sweetenerGrams: "18", nutritionEstimate: { status: "calculated", calories: 72 } });
  assert.equal(result.nutritionEstimate, undefined, sweetening);
}

for (const sweetenerGrams of ["", "abc", "-2"]) {
  const result = attachHydrationNutritionEstimate({ sweetening: "Con azúcar", sweetenerGrams, nutritionEstimate: { status: "calculated", calories: 72 } });
  assert.equal(result.nutritionEstimate, undefined, sweetenerGrams);
}

console.log("NIÚMI hydration nutrition estimate: PASS");
