import assert from "node:assert/strict";
import {
  analyzeWeeklyMenuNeeds, buildWeeklyShoppingList, buildEmergencyWeeklyMeals,
  generateWeeklyMenu, summarizeMenuInventory
} from "../weekly-menu-engine.mjs";

const recipe = (id, name, ingredients, servings = 2, macros = {}) => ({
  id, data: { name, servings, ingredients, calories: macros.calories ?? 800, protein: macros.protein ?? 60, carbs: macros.carbs ?? 80, fat: macros.fat ?? 20, cost: macros.cost ?? 50 }
});
const recipes = [
  recipe("r1", "Pollo con arroz", [{ name: "Pollo", grams: 300 }, { name: "Arroz", grams: 200 }, { name: "Zanahoria", grams: 100 }]),
  recipe("r2", "Arroz con verduras", [{ name: "Arroz", grams: 150 }, { name: "Zanahoria", grams: 100 }]),
  recipe("r3", "Huevos con frijoles", [{ name: "Huevo", grams: 100 }, { name: "Frijoles", grams: 160 }])
];
const inventory = [
  { data: { product: "Pollo", quantity: 0.2, unit: "kg", status: "Disponible" } },
  { data: { product: "Arroz", quantity: 0.5, unit: "kg", status: "Disponible" } },
  { data: { product: "Zanahoria", quantity: 50, unit: "g", status: "Disponible" } },
  { data: { product: "Huevo", quantity: 4, unit: "pieza", equivalenceValue: 50, equivalenceUnit: "g", status: "Disponible" } },
  { data: { product: "Frijoles", quantity: 1, unit: "paquete", status: "Disponible" } }
];

const needs = analyzeWeeklyMenuNeeds({
  plans: [{ data: { recipeId: "r1", servings: 4 } }, { data: { recipeId: "r2", servings: 2 } }],
  recipes, inventory
});
assert.equal(needs.find(item => item.name === "Pollo").neededGrams, 600);
assert.equal(needs.find(item => item.name === "Pollo").missingGrams, 400);
assert.equal(needs.find(item => item.name === "Arroz").neededGrams, 550);
assert.equal(needs.find(item => item.name === "Arroz").missingGrams, 50);
assert.equal(needs.find(item => item.name === "Zanahoria").neededGrams, 300);
assert.equal(needs.find(item => item.name === "Zanahoria").missingGrams, 250);
assert.equal(buildWeeklyShoppingList({ plans: [{ data: { recipeId: "r1", servings: 2 } }], recipes, inventory }).length, 2);

const unknown = summarizeMenuInventory([{ data: { product: "Aceite", quantity: 1, unit: "botella", status: "Disponible" } }]);
assert.equal(unknown.get("aceite").hasUnknownQuantity, true);
const uncertainNeeds = analyzeWeeklyMenuNeeds({
  plans: [{ data: { recipeId: "oil", servings: 1 } }],
  recipes: [recipe("oil", "Comida con aceite", [{ name: "Aceite", grams: 10 }], 1)],
  inventory: [{ data: { product: "Aceite", quantity: 1, unit: "botella", status: "Disponible" } }]
});
assert.equal(uncertainNeeds[0].status, "needs_verification");

const emergency = buildEmergencyWeeklyMeals({
  recipes: [recipe("r", "Comida posible", [{ name: "Pollo", grams: 100 }, { name: "Arroz", grams: 100 }], 2)],
  inventory: [
    { data: { product: "Pollo", quantity: 0.2, unit: "kg", status: "Disponible" } },
    { data: { product: "Arroz", quantity: 0.2, unit: "kg", status: "Disponible" } }
  ], servings: 2
});
assert.equal(emergency.length, 1);
assert.equal(buildEmergencyWeeklyMeals({
  recipes: [recipe("r", "Comida no disponible", [{ name: "Pollo", grams: 100 }], 1)],
  inventory: [{ data: { product: "Pollo", quantity: 1, unit: "botella", status: "Disponible" } }]
}).length, 0);

const draft = generateWeeklyMenu({
  recipes, inventory, days: ["Lunes", "Martes"], mealTypes: ["Comida"], servings: 2, budgetPerDay: 100
});
assert.equal(draft.draft.length, 2);
assert.ok(draft.draft.every(item => item.servings === 2 && item.recipeId));
assert.equal(draft.draft[0].dish !== draft.draft[1].dish, true, "The draft should avoid repeating a recipe when alternatives exist.");
assert.equal(draft.draft[0].estimatedCost, 50);

const costlessRecipe = { id: "costless", data: { name: "Arroz con pollo", servings: 2, ingredients: [{ name: "Pollo", grams: 200 }, { name: "Arroz", grams: 100 }] } };
const pricedStock = [
  { data: { product: "Pollo", quantity: 1, unit: "kg", cost: 120, status: "Disponible" } },
  { data: { product: "Arroz", quantity: 1, unit: "kg", cost: 30, status: "Disponible" } }
];
const pricedDraft = generateWeeklyMenu({ recipes: [costlessRecipe], inventory: pricedStock, days: ["Lunes"], mealTypes: ["Comida"], servings: 2 });
assert.equal(pricedDraft.draft[0].estimatedCost, 27, "Inventory unit prices should estimate a recipe cost when the recipe has no saved cost.");

console.log("NIÚMI weekly menu engine: PASS");
