import assert from "node:assert/strict";
import { calculateNaturalFoodNutrition } from "../natural-food-nutrition.mjs";

const catalog = [
  { id: "food-oats", data: {
    food: "Avena seca", portion: "100 g",
    calories: 389, protein: 16.9, carbs: 66.3, fat: 6.9, fiber: 10.6, sodium: 2,
    source: "Etiqueta nutrimental de prueba", sourceType: "label"
  } },
  { id: "food-yogurt", data: {
    food: "Yogur natural", portion: "150 g",
    calories: 90, protein: 6, carbs: 9, fat: 3, fiber: 0, sodium: 70,
    source: "Etiqueta nutrimental de prueba", sourceType: "label"
  } },
  { id: "food-incomplete", data: {
    food: "Alimento incompleto", portion: "100 g",
    calories: 100, protein: 2, carbs: "", fat: 1,
    source: "Etiqueta incompleta", sourceType: "label"
  } }
];

const calculated = calculateNaturalFoodNutrition({
  catalog,
  ingredients: [
    { foodId: "food-oats", grams: 40 },
    { foodId: "food-yogurt", grams: 150 }
  ]
});
assert.equal(calculated.status, "calculated");
assert.deepEqual(calculated.totals, { calories: 245.6, protein: 12.76, carbs: 35.52, fat: 5.76, fiber: 4.24, sodium: 70.8 });
assert.equal(calculated.items[0].grams, 40);

const missingQuantity = calculateNaturalFoodNutrition({
  catalog,
  ingredients: [{ foodId: "food-oats" }]
});
assert.equal(missingQuantity.status, "needs_confirmation");
assert.equal(missingQuantity.totals, null);
assert.equal(missingQuantity.pending[0].status, "quantity_pending");

const missingFoodData = calculateNaturalFoodNutrition({
  catalog,
  ingredients: [{ foodId: "food-incomplete", grams: 50 }]
});
assert.equal(missingFoodData.status, "needs_confirmation");
assert.equal(missingFoodData.totals, null);
assert.equal(missingFoodData.pending[0].status, "nutrition_unavailable");

const partial = calculateNaturalFoodNutrition({
  catalog,
  ingredients: [
    { foodId: "food-oats", grams: 40 },
    { foodId: "unknown-food", grams: 20 }
  ]
});
assert.equal(partial.items[0].status, "calculated");
assert.equal(partial.totals, null, "No debe mostrar totales parciales como si fueran la comida completa.");

console.log("NIÚMI natural food nutrition engine: PASS");

const eggCatalog = [{ id: "food-egg", data: {
  food: "Huevo", portion: "100 g",
  calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5, fiber: 0, sodium: 142,
  source: "Ficha nutrimental de prueba", sourceType: "verified-reference"
} }];
const confirmedEggEquivalence = [{
  id: "eq-egg-piece", kind: "equivalenciasAlimentos",
  data: { foodKey: "huevo", unit: "pieza", gramsPerUnit: 50, confirmed: true }
}];

const equivalentEggs = calculateNaturalFoodNutrition({
  catalog: eggCatalog,
  equivalences: confirmedEggEquivalence,
  ingredients: [{ foodId: "food-egg", foodName: "huevos", quantity: 2, unit: "pieza" }]
});
assert.equal(equivalentEggs.status, "calculated");
assert.equal(equivalentEggs.items[0].grams, 100);
assert.equal(equivalentEggs.items[0].quantityMethod, "user-confirmed");
assert.deepEqual(equivalentEggs.totals, { calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5, fiber: 0, sodium: 142 });

const unconfirmedEggs = calculateNaturalFoodNutrition({
  catalog: eggCatalog,
  ingredients: [{ foodId: "food-egg", foodName: "huevos", quantity: 2, unit: "pieza" }]
});
assert.equal(unconfirmedEggs.status, "needs_confirmation");
assert.equal(unconfirmedEggs.totals, null);
assert.equal(unconfirmedEggs.pending[0].status, "quantity_pending");

const unknownOptional = calculateNaturalFoodNutrition({ catalog: [{ id: "no-fiber", data: { food: "Ficha sin fibra", portion: "100 g", calories: 100, protein: 5, carbs: 10, fat: 2, source: "Prueba", sourceType: "label" } }], ingredients: [{ foodId: "no-fiber", grams: 50 }] });
assert.equal(unknownOptional.status, "calculated");
assert.equal(unknownOptional.totals.calories, 50);
assert.equal(unknownOptional.totals.fiber, null, "La fibra ausente no se convierte en cero.");
assert.equal(unknownOptional.totals.sodium, null, "El sodio ausente no se convierte en cero.");
