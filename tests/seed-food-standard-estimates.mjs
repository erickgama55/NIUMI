import test from "node:test";
import assert from "node:assert/strict";
import { SEED_FOOD_CATALOG } from "../seed-food-catalog.mjs";
import { calculateNaturalFoodNutrition } from "../natural-food-nutrition.mjs";

test("standard average egg supplies traceable fiber and sodium without guessing a portion", () => {
  const egg = SEED_FOOD_CATALOG.find(entry => entry.id === "seed-egg-standard");
  assert.ok(egg);
  assert.equal(egg.data.portion, "100 g");
  assert.equal(egg.data.fiber, 0);
  assert.equal(egg.data.sodium, 133);
  const result = calculateNaturalFoodNutrition({
    catalog: [egg],
    ingredients: [{ foodId: egg.id, grams: 50 }]
  });
  assert.equal(result.status, "calculated");
  assert.equal(result.totals.fiber, 0);
  assert.equal(result.totals.sodium, 66.5);
  assert.equal(result.totals.calories, 74.5);
});

test("standard food seeds preserve unknown nutrients instead of inventing zeros", () => {
  const food = {
    id: "unknown-fiber",
    data: {
      food: "Alimento sin fibra reportada", portion: "100 g",
      calories: 100, protein: 5, carbs: 10, fat: 2,
      source: "Ficha de prueba", sourceType: "label"
    }
  };
  const result = calculateNaturalFoodNutrition({ catalog: [food], ingredients: [{ foodId: food.id, grams: 50 }] });
  assert.equal(result.status, "calculated");
  assert.equal(result.totals.fiber, null);
  assert.equal(result.totals.sodium, null);
});
