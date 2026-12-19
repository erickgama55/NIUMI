import assert from "node:assert/strict";
import {
  analyzeWeeklyMenuNeeds, buildWeeklyShoppingList, buildEmergencyWeeklyMeals,
  generateWeeklyMenu, summarizeMenuInventory, buildSmartMealCandidates, buildPlannedNutritionSnapshot, filterDuplicateWeeklyPlans, updateWeeklyPlanDraft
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

const expiredInventory = summarizeMenuInventory([{
  data: { product: "Arroz", quantity: 1, unit: "kg", status: "Disponible", expiry: "2000-01-01" }
}]);
assert.equal(expiredInventory.has("arroz"), false, "Expired stock must not count as available.");
const invalidExpiryInventory = summarizeMenuInventory([{
  data: { product: "Arroz", quantity: 1, unit: "kg", status: "Disponible", expiry: "2026-99-99" }
}]);
assert.equal(invalidExpiryInventory.get("arroz").grams, 0);
assert.equal(invalidExpiryInventory.get("arroz").hasUnknownQuantity, true,
  "An invalid expiry date must remain uncertain rather than usable stock.");
const freshInventory = summarizeMenuInventory([{
  data: { product: "Arroz", quantity: 1, unit: "kg", status: "Disponible", expiry: "2999-12-31" }
}]);
assert.equal(freshInventory.get("arroz").grams, 1000);
const expiredNeeds = analyzeWeeklyMenuNeeds({
  plans: [{ data: { recipeId: "expired-rice", servings: 1 } }],
  recipes: [recipe("expired-rice", "Arroz", [{ name: "Arroz", grams: 100 }], 1)],
  inventory: [{ data: { product: "Arroz", quantity: 1, unit: "kg", status: "Disponible", expiry: "2000-01-01" } }]
});
assert.equal(expiredNeeds[0].availableGrams, 0);
assert.equal(expiredNeeds[0].missingGrams, 100);
assert.equal(expiredNeeds[0].status, "missing");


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


const library = buildSmartMealCandidates([
  { id: "lunch1", meal: "Comida", name: "Tazón de frijoles", kcal: 400, protein: 20, carbs: 60, fat: 8, cost: 18, minutes: 15, tags: ["vegano"], ingredients: ["3/4 taza de frijoles cocidos (90 g)", "1 jitomate", "2 tortillas"] },
  { id: "breakfast1", meal: "Desayuno", name: "Huevos con frijoles", kcal: 350, protein: 22, carbs: 30, fat: 12, cost: 16, minutes: 10, tags: ["vegetariano"], ingredients: ["2 huevos", "1/2 taza de frijoles cocidos (80 g)"] },
  { id: "breakfast2", meal: "Desayuno", name: "Avena con manzana", kcal: 300, protein: 8, carbs: 55, fat: 6, cost: 10, minutes: 8, tags: ["vegano"], ingredients: ["40 g de avena", "1 manzana"] }
]);
assert.equal(library[0].data.ingredients[0].name, "frijoles cocidos");
assert.equal(library[0].data.ingredients[0].grams, 90);
assert.equal(library[0].data.ingredients[1].grams, null, "Unknown gram quantities must remain unknown.");
assert.ok(library.find(item => item.id === "smart:breakfast1").data.ingredients.some(item => item.name === "huevos"), "Ingredient names must not be stripped when the unit word is also the food.");
const libraryDraft = generateWeeklyMenu({
  recipes: library, inventory: [{ data: { product: "frijoles cocidos", quantity: 0.5, unit: "kg", status: "Disponible" } }],
  days: ["Lunes", "Martes"], mealTypes: ["Desayuno"], servings: 1
});
assert.equal(libraryDraft.draft.length, 2);
assert.ok(libraryDraft.draft.every(item => item.source === "niumi-library" && item.recipeSnapshot));
assert.notEqual(libraryDraft.draft[0].recipeId, libraryDraft.draft[1].recipeId, "The planner should diversify library suggestions before repeating.");
const blockedByAllergy = generateWeeklyMenu({
  recipes: library, days: ["Lunes"], mealTypes: ["Desayuno"], servings: 1,
  preferences: { allergies: ["huevo"] }
});
assert.equal(blockedByAllergy.draft[0].dish, "Avena con manzana");
const veganOnly = generateWeeklyMenu({
  recipes: library, days: ["Lunes"], mealTypes: ["Desayuno"], servings: 1,
  preferences: { foodPattern: "vegan" }
});
assert.equal(veganOnly.draft[0].dish, "Avena con manzana");
const fastOnly = generateWeeklyMenu({
  recipes: library, days: ["Lunes"], mealTypes: ["Desayuno"], servings: 1,
  preferences: { maxCookingMinutes: 5 }
});
assert.equal(fastOnly.draft.length, 0, "Recipes exceeding the profile cooking-time limit must be excluded.");
const libraryNeeds = analyzeWeeklyMenuNeeds({
  plans: [{ data: { recipeId: "smart:lunch1", recipeSnapshot: library[0].data, servings: 1 } }],
  recipes: [], inventory: []
});
assert.ok(libraryNeeds.some(item => item.status === "needs_recipe_quantity"), "Unquantified ingredients must be flagged, not silently ignored.");
assert.ok(buildWeeklyShoppingList({
  plans: [{ data: { recipeId: "smart:lunch1", recipeSnapshot: library[0].data, servings: 1 } }],
  recipes: [], inventory: []
}).some(item => item.status === "needs_recipe_quantity"));


const detailed = buildSmartMealCandidates([{id:"detail",meal:"Desayuno",name:"Avena de prueba",kcal:300,protein:12,carbs:50,fat:6,cost:10,minutes:8,ingredients:["1/2 taza de avena (40 g)","2 huevos","1 manzana chica"],steps:"Cocer y servir."}])[0];
assert.equal(detailed.data.ingredients[0].grams,40);
assert.equal(detailed.data.ingredients[0].quantityStatus,"verified_mass");
assert.equal(detailed.data.ingredients[1].grams,null,"Unit counts must not be converted to grams without an explicit equivalence.");
assert.equal(detailed.data.ingredients[1].quantityLabel,"2 huevos");
assert.equal(detailed.data.ingredients[2].grams,null);
assert.equal(detailed.data.steps,"Cocer y servir.");
const detailDraft = generateWeeklyMenu({recipes:[detailed],days:["Lunes"],mealTypes:["Desayuno"],servings:1});
assert.equal(detailDraft.draft[0].recipeDetails.ingredients.length,3);
assert.equal(detailDraft.draft[0].recipeDetails.steps,"Cocer y servir.");
assert.equal(detailDraft.draft[0].recipeDetails.ingredients[1].verified,false);
assert.equal(detailDraft.draft[0].recipeSnapshot.steps,"Cocer y servir.");


const confirmedEquivalences = [{
  id: "eq-apple", kind: "equivalenciasAlimentos",
  data: { foodName: "Manzana", foodKey: "manzana", unit: "pieza", gramsPerUnit: 150, confirmed: true }
}];
const pieceRecipe = recipe("piece-meal", "Avena con manzana", [
  { name: "Manzana", quantityValue: 1, quantityUnit: "pieza", quantityLabel: "1 pieza" },
  { name: "Avena", grams: 40 }
], 1);
const pieceDraft = generateWeeklyMenu({
  recipes: [pieceRecipe],
  inventory: [{ data: { product: "Manzana", quantity: 2, unit: "pieza", equivalenceValue: 150, equivalenceUnit: "g", status: "Disponible" } }],
  days: ["Lunes"], mealTypes: ["Desayuno"], servings: 1, equivalences: confirmedEquivalences
});
assert.equal(pieceDraft.draft[0].recipeDetails.ingredients[0].grams, 150);
assert.equal(pieceDraft.draft[0].recipeDetails.ingredients[0].verified, true);
assert.equal(pieceDraft.draft[0].recipeDetails.ingredients[0].equivalenceId, "eq-apple");
const pieceNeeds = analyzeWeeklyMenuNeeds({
  plans: [{ data: { recipeId: "piece-meal", servings: 1 } }],
  recipes: [pieceRecipe],
  inventory: [{ data: { product: "Manzana", quantity: 1, unit: "pieza", equivalenceValue: 150, equivalenceUnit: "g", status: "Disponible" } }],
  equivalences: confirmedEquivalences
});
assert.equal(pieceNeeds.find(item => item.name === "Manzana").neededGrams, 150);
assert.equal(pieceNeeds.find(item => item.name === "Manzana").missingGrams, 0);
const autoInventoryNeeds = analyzeWeeklyMenuNeeds({
  plans: [{ data: { recipeId: "piece-meal", servings: 1 } }],
  recipes: [pieceRecipe],
  inventory: [{ data: { product: "Manzana", quantity: 1, unit: "pieza", status: "Disponible" } }],
  equivalences: confirmedEquivalences
});
assert.equal(autoInventoryNeeds.find(item => item.name === "Manzana").availableGrams, 0,
  "Recipe equivalences must not silently convert inventory quantities.");
assert.equal(autoInventoryNeeds.find(item => item.name === "Manzana").missingGrams, 150);
assert.equal(autoInventoryNeeds.find(item => item.name === "Manzana").status, "needs_verification");
assert.equal(buildEmergencyWeeklyMeals({
  recipes: [pieceRecipe],
  inventory: [
    { data: { product: "Manzana", quantity: 1, unit: "pieza", status: "Disponible" } },
    { data: { product: "Avena", quantity: 40, unit: "g", status: "Disponible" } }
  ],
  servings: 1, equivalences: confirmedEquivalences
}).length, 0, "Emergency meals must not assume a piece-to-gram inventory conversion.");
assert.equal(buildEmergencyWeeklyMeals({
  recipes: [pieceRecipe],
  inventory: [
    { data: { product: "Manzana", quantity: 1, unit: "pieza", equivalenceValue: 150, equivalenceUnit: "g", status: "Disponible" } },
    { data: { product: "Avena", quantity: 40, unit: "g", status: "Disponible" } }
  ],
  servings: 1, equivalences: confirmedEquivalences
}).length, 1, "Emergency meals may use inventory only after its own equivalence is confirmed.");
const unconfirmedPiece = analyzeWeeklyMenuNeeds({
  plans: [{ data: { recipeId: "piece-meal", servings: 1 } }],
  recipes: [pieceRecipe], inventory: [],
  equivalences: [{ id: "bad", data: { foodKey: "manzana", unit: "pieza", gramsPerUnit: 150, confirmed: false } }]
});
assert.equal(unconfirmedPiece.find(item => item.name === "Manzana").status, "needs_recipe_quantity");


const parsedQuantities = buildSmartMealCandidates([{
  id: "quantity-parser", meal: "Desayuno", name: "Prueba de cantidades",
  ingredients: ["1 manzana", "1/2 taza de frijoles", "2 huevos", "1 pizca de sal", "40 g de avena"]
}])[0].data.ingredients;
assert.equal(parsedQuantities.find(item => item.name === "manzana").quantityValue, 1);
assert.equal(parsedQuantities.find(item => item.name === "manzana").quantityUnit, "pieza");
assert.equal(parsedQuantities.find(item => item.name === "frijoles").quantityValue, 0.5);
assert.equal(parsedQuantities.find(item => item.name === "frijoles").quantityUnit, "taza");
assert.equal(parsedQuantities.find(item => item.name === "huevos").quantityUnit, "pieza");
assert.equal(parsedQuantities.find(item => item.name === "sal").quantityUnit, null, "Unknown measures must not be reinterpreted as pieces.");
assert.equal(parsedQuantities.find(item => item.name === "avena").grams, 40);
const parsedAppleRecipe = { id: "smart:apple", data: { name: "Manzana", servings: 1, ingredients: [parsedQuantities.find(item => item.name === "manzana")] } };
const parsedAppleDraft = generateWeeklyMenu({
  recipes: [parsedAppleRecipe], days: ["Lunes"], mealTypes: ["Desayuno"], servings: 1,
  equivalences: confirmedEquivalences
});
assert.equal(parsedAppleDraft.draft[0].recipeDetails.ingredients[0].grams, 150);
assert.equal(parsedAppleDraft.draft[0].recipeDetails.ingredients[0].verified, true);


const accentedPortion = buildSmartMealCandidates([{
  id: "accented-portion", meal: "Comida", name: "Arroz",
  ingredients: ["1 porción de arroz", "1 kg de arroz"]
}])[0].data.ingredients;
assert.equal(accentedPortion.find(item => item.quantityUnit === "kg").name, "arroz");
assert.equal(accentedPortion.find(item => item.quantityUnit === "kg").grams, 1000);
assert.equal(accentedPortion.find(item => item.quantityUnit === "kg").quantityStatus, "verified_mass");
assert.equal(accentedPortion.find(item => item.quantityUnit === "porcion").quantityValue, 1);
const directMassDraft = generateWeeklyMenu({
  recipes: [{ id: "kg-rice", data: { name: "Arroz", servings: 1, ingredients: [accentedPortion.find(item => item.quantityUnit === "kg")] } }],
  days: ["Lunes"], mealTypes: ["Comida"], servings: 1
});
assert.equal(directMassDraft.draft[0].recipeDetails.ingredients[0].grams, 1000);



const personalSavedRecipe = { id: "saved-personal", source: "personal-recipe", data: { name: "Pollo familiar", servings: 4, ingredients: [{ name: "Pollo", grams: 400 }], calories: 1600, protein: 160, carbs: null, fat: 40, cost: 120 } };
const personalMenu = generateWeeklyMenu({ recipes: [personalSavedRecipe], days: ["Lunes"], mealTypes: ["Comida"], servings: 2 });
assert.equal(personalMenu.draft.length, 1, "Saved personal recipes should be eligible for the weekly planner.");
assert.equal(personalMenu.draft[0].recipeId, "saved-personal");
assert.equal(personalMenu.draft[0].source, "personal-recipe");
assert.deepEqual(buildPlannedNutritionSnapshot({ data: personalSavedRecipe.data }, 2), {
  calories: 800, protein: 80, carbs: null, fat: 20, cost: 60
}, "The saved snapshot must reflect selected servings and preserve missing macros as null.");
assert.deepEqual(buildPlannedNutritionSnapshot({ data: { servings: 2, calories: 500 } }, 3), {
  calories: 750, protein: null, carbs: null, fat: null, cost: null
}, "Unknown nutrients must remain null in the snapshot.");



const existingWeekly = [
  { id: "old-1", kind: "plansemanal", profileId: "owner", data: { weekOf: "2026-12-21", day: "Lunes", meal: "Comida", recipeId: "saved-personal" } },
  { id: "paty-1", kind: "plansemanal", profileId: "paty", data: { weekOf: "2026-12-21", day: "Lunes", meal: "Comida", recipeId: "paty-recipe" } }
];
const proposedWeekly = [
  { kind: "plansemanal", data: { weekOf: "2026-12-21", day: "Lunes", meal: "Comida", recipeId: "saved-personal" } },
  { kind: "plansemanal", data: { weekOf: "2026-12-21", day: "Lunes", meal: "Comida", recipeId: "saved-personal" } },
  { kind: "plansemanal", data: { weekOf: "2026-12-21", day: "Lunes", meal: "Comida", recipeId: "another-recipe" } },
  { kind: "plansemanal", data: { weekOf: "2026-12-28", day: "Lunes", meal: "Comida", recipeId: "saved-personal" } },
  { kind: "plansemanal", data: { weekOf: "2026-12-21", day: "Martes", meal: "Comida", recipeId: "saved-personal" } },
  { kind: "plansemanal", data: { weekOf: "2026-12-21", day: "Lunes", meal: "Comida", recipeId: "paty-recipe" } }
];
const dedupedOwner = filterDuplicateWeeklyPlans(existingWeekly, proposedWeekly, "owner");
assert.equal(dedupedOwner.duplicates.length, 2, "Existing slots and repeated candidates in one batch must be rejected.");
assert.equal(dedupedOwner.accepted.length, 4, "Different recipes, weeks, days, and profile-specific plans remain eligible.");
const dedupedPaty = filterDuplicateWeeklyPlans(existingWeekly, [proposedWeekly[5]], "paty");
assert.equal(dedupedPaty.accepted.length, 0, "A profile must detect its own existing plan.");
const noRecipeId = filterDuplicateWeeklyPlans(existingWeekly, [{ kind: "plansemanal", data: { weekOf: "2026-12-21", day: "Lunes", meal: "Comida" } }], "owner");
assert.equal(noRecipeId.accepted.length, 1, "Entries without recipe IDs are not deduplicated heuristically.");



const originallyPlannedRecipe = recipe("snapshot-recipe", "Pollo con arroz", [
  { name: "Pollo", grams: 300 }, { name: "Arroz", grams: 200 }
], 2);
const immutablePlan = { kind: "plansemanal", data: {
  recipeId: "snapshot-recipe", servings: 2,
  recipeSnapshot: structuredClone(originallyPlannedRecipe.data)
} };
const editedRecipe = recipe("snapshot-recipe", "Pollo con verduras", [
  { name: "Brócoli", grams: 500 }, { name: "Calabaza", grams: 400 }
], 2);
const snapshotNeeds = analyzeWeeklyMenuNeeds({
  plans: [immutablePlan], recipes: [editedRecipe], inventory: []
});
assert.deepEqual(snapshotNeeds.map(item => item.name).sort(), ["Arroz", "Pollo"],
  "Inventory audits must use the saved recipe snapshot, not a subsequently edited recipe.");
assert.equal(snapshotNeeds.find(item => item.name === "Pollo").neededGrams, 300);
const legacyPlanNeeds = analyzeWeeklyMenuNeeds({
  plans: [{ kind: "plansemanal", data: { recipeId: "snapshot-recipe", servings: 2 } }],
  recipes: [editedRecipe], inventory: []
});
assert.deepEqual(legacyPlanNeeds.map(item => item.name).sort(), ["Brócoli", "Calabaza"],
  "Legacy plans without a snapshot should continue resolving their recipe reference.");

const editablePlan = {
  id: "editable-plan", kind: "plansemanal", profileId: "owner",
  data: {
    day: "Lunes", meal: "Comida", servings: 2, recipeId: "saved-personal",
    recipeSnapshot: structuredClone(personalSavedRecipe.data),
    nutritionSnapshot: buildPlannedNutritionSnapshot(personalSavedRecipe, 2),
    weekOf: "2026-12-21"
  }
};
const editedPlan = updateWeeklyPlanDraft(editablePlan, { day: "Martes", meal: "Cena", servings: 3 });
assert.equal(editedPlan.data.day, "Martes");
assert.equal(editedPlan.data.meal, "Cena");
assert.equal(editedPlan.data.servings, 3);
assert.deepEqual(editedPlan.data.recipeSnapshot, editablePlan.data.recipeSnapshot,
  "Editing a plan must preserve the original recipe snapshot.");
assert.deepEqual(editedPlan.data.nutritionSnapshot, {
  calories: 1200, protein: 120, carbs: null, fat: 30, cost: 90
}, "Changing servings must rescale only known saved nutrients and preserve nulls.");
assert.equal(updateWeeklyPlanDraft(editablePlan, { servings: 0 }), null);
assert.equal(updateWeeklyPlanDraft(editablePlan, { servings: 31 }), null);
assert.equal(updateWeeklyPlanDraft(editablePlan, { day: "Día inválido" }), null);
assert.equal(updateWeeklyPlanDraft({ ...editablePlan, data: { ...editablePlan.data, completedAt: "2026-12-18T10:00:00Z" } }, { servings: 4 }).data.servings, 4,
  "A stale completion timestamp alone must not lock a plan; the UI verifies real consumption.");
assert.equal(updateWeeklyPlanDraft({ ...editablePlan, data: { ...editablePlan.data, nutritionRecordId: "missing-nutrition-record" } }, { servings: 4 }).data.servings, 4,
  "A dangling nutrition record ID alone must not lock a plan.");
const legacyEditable = updateWeeklyPlanDraft({
  id: "legacy", kind: "plansemanal", data: { day: "Lunes", meal: "Comida", servings: 1, recipeId: "saved-personal" }
}, { servings: 2 }, personalSavedRecipe);
assert.deepEqual(legacyEditable.data.recipeSnapshot, personalSavedRecipe.data,
  "Legacy plans acquire a snapshot only when a saved recipe is available.");
assert.equal(legacyEditable.data.nutritionSnapshot.protein, 80);
console.log("NIÚMI weekly menu engine and editing: PASS");


const legacySnapshotOnly = updateWeeklyPlanDraft({
  id: "legacy-snapshot-only", kind: "plansemanal",
  data: { day: "Lunes", meal: "Comida", servings: 2, nutritionSnapshot: { calories: 500, protein: 30, carbs: null, fat: 10, cost: 20 } }
}, { servings: 3 });
assert.deepEqual(legacySnapshotOnly.data.nutritionSnapshot, {
  calories: 750, protein: 45, carbs: null, fat: 15, cost: 30
}, "Legacy nutrition-only snapshots must scale from their previous planned servings.");
