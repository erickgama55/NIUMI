import assert from "node:assert/strict";
import { analyzeWeeklyMenuNeeds, buildWeeklyShoppingList, buildEmergencyWeeklyMeals, generateWeeklyMenu } from "../weekly-menu-engine.mjs";
import { analyzeRecipeAvailability, auditWeeklyInventory, calculateRecipeTotals } from "../recipe-engine.mjs";
import { buildWeeklyFoodSummary } from "../weekly-food-summary.mjs";
import { buildDailyReview } from "../daily-review.mjs";
import { buildWellbeingTrends } from "../wellbeing-trends.mjs";
import { rankMealOptions, matchMealInventory } from "../smart-meals.mjs";
import { validateFoodEquivalence, resolveFoodQuantityToGrams } from "../food-equivalences.mjs";

const stock = (product, quantity, unit = "g", extra = {}) => ({ data: { product, quantity, unit, status: "Disponible", ...extra } });

// 1. Duplicate ingredients aggregate by normalized name before comparing stock.
const dupRecipe = { id: "dup", data: { name: "Pollo doble", servings: 1, mealType: "Comida", ingredients: [{ name: "Pollo", grams: 100 }, { name: " pollo ", grams: 100 }] } };
const dupAvailability = analyzeRecipeAvailability({ recipe: dupRecipe, inventory: [stock("Pollo", 150)] });
assert.equal(dupAvailability.canPrepare, false, "Pollo 100+100 against 150 g stock is not preparable.");
assert.equal(dupAvailability.maxServings, 0.75);
assert.equal(dupAvailability.ingredients.length, 1);
assert.equal(dupAvailability.ingredients[0].required, 200);
assert.equal(dupAvailability.ingredients[0].missing, 50);
assert.equal(buildEmergencyWeeklyMeals({ recipes: [dupRecipe], inventory: [stock("Pollo", 150)] }).length, 0);
assert.equal(buildEmergencyWeeklyMeals({ recipes: [dupRecipe], inventory: [stock("Pollo", 200)] })[0].ingredients[0].requiredGrams, 200);
const dupNeeds = analyzeWeeklyMenuNeeds({ plans: [{ data: { recipeId: "dup", servings: 1 } }], recipes: [dupRecipe], inventory: [stock("Pollo", 150)] });
assert.equal(dupNeeds[0].neededGrams, 200);
assert.equal(dupNeeds[0].missingGrams, 50);
const dupDraft = generateWeeklyMenu({ recipes: [dupRecipe], inventory: [stock("Pollo", 150)], days: ["Lunes"], mealTypes: ["Comida"], servings: 1 });
assert.equal(dupDraft.draft[0].inventoryCoverage, 0, "Coverage must compare the aggregated 200 g, not two 100 g checks.");

// 2. A known shortfall wins over needs_recipe_quantity; the flag stays separate.
const mixedRecipe = { id: "mixed", data: { name: "Pollo mixto", servings: 1, ingredients: [{ name: "Pollo", grams: 200 }, { name: "Pollo", quantityValue: 1, quantityUnit: "pieza" }] } };
const mixedNeeds = analyzeWeeklyMenuNeeds({ plans: [{ data: { recipeId: "mixed", servings: 1 } }], recipes: [mixedRecipe], inventory: [stock("Pollo", 50)] });
assert.equal(mixedNeeds[0].missingGrams, 150);
assert.equal(mixedNeeds[0].status, "missing", "missingGrams > 0 must reach shopping as missing.");
assert.equal(mixedNeeds[0].needsRecipeQuantity, true);
assert.ok(buildWeeklyShoppingList({ plans: [{ data: { recipeId: "mixed", servings: 1 } }], recipes: [mixedRecipe], inventory: [stock("Pollo", 50)] }).some(item => item.status === "missing"));

// 3. Allergy aliases match on word boundaries: gluten must not block panela via «pan».
const panelaRecipe = { id: "panela", data: { name: "Queso panela asado", servings: 1, mealType: "Comida", ingredients: [{ name: "Queso panela", grams: 90 }] } };
const bolilloRecipe = { id: "bolillo", data: { name: "Mollete", servings: 1, mealType: "Comida", ingredients: [{ name: "Bolillo", grams: 60 }] } };
const glutenDraft = generateWeeklyMenu({ recipes: [bolilloRecipe, panelaRecipe], inventory: [], days: ["Lunes"], mealTypes: ["Comida"], servings: 1, preferences: { allergies: ["gluten"] } });
assert.equal(glutenDraft.draft[0].dish, "Queso panela asado", "«pan» inside «panela» must not trigger a gluten block.");
const glutenBreakfast = rankMealOptions("Desayuno", {}, Infinity, "", {}, { allergies: ["gluten"] });
assert.ok(glutenBreakfast.some(meal => meal.id === "b03"), "Quesadillas de panela stay available for gluten allergy.");
assert.ok(glutenBreakfast.every(meal => meal.id !== "b05"), "Bolillo meals stay blocked for gluten allergy.");
const manzanaRecipe = { id: "manzana", data: { name: "Manzana", servings: 1, mealType: "Comida", ingredients: [{ name: "Manzana", grams: 150 }] } };
assert.equal(generateWeeklyMenu({ recipes: [manzanaRecipe], days: ["Lunes"], mealTypes: ["Comida"], preferences: { allergies: ["mani"] } }).draft.length, 1,
  "«mani» inside «manzana» must not trigger a peanut block.");

// 4. matchMealInventory ignores preparation/optional tokens and expired stock.
const tokenMatch = matchMealInventory(
  { ingredients: ["120 g de pollo cocido", "limón al gusto", "chile opcional"] },
  ["Arroz cocido", "Limón"]
);
assert.deepEqual(tokenMatch.matchedIngredients, ["limón al gusto"],
  "«cocido» must not match pollo against arroz cocido; «al gusto» is not an ingredient.");
assert.equal(tokenMatch.matchedCount, 1);
const expiredMatch = matchMealInventory(
  { ingredients: ["pollo cocido", "limón al gusto"] },
  [stock("Pollo", 500, "g", { expiry: "2000-01-01" }), stock("Limón", 2, "pieza", { expiry: "2999-12-31" })]
);
assert.deepEqual(expiredMatch.matchedIngredients, ["limón al gusto"], "Expired inventory never counts as available.");
assert.equal(matchMealInventory({ ingredients: ["pollo"] }, [{ product: "Pollo", expiry: "2000-01-01" }]).matchedCount, 0);

// 5. Weekly summary: late linked consumption counts; duplicates do not inflate %.
const weekNow = new Date(2026, 11, 22, 20, 0, 0);
const plan = (id, extra = {}) => ({ id, kind: "plansemanal", profileId: "owner", data: { weekOf: "2026-12-14", day: "Viernes", meal: "Comida", recipeId: "r1", ...extra } });
const linkedFood = (id, planId, when) => ({ id, kind: "nutricion", profileId: "owner", createdAt: when.toISOString(), data: { plannedMealId: planId, calories: 500, protein: 30 } });
const lateSummary = buildWeeklyFoodSummary({
  records: [plan("p1"), linkedFood("f1", "p1", new Date(2026, 11, 21, 12))],
  weekOf: "2026-12-14", profileId: "owner", now: weekNow
});
assert.equal(lateSummary.completed.length, 1, "Consumption after the plan week still completes the plan.");
assert.equal(lateSummary.percent, 100);
const futureSummary = buildWeeklyFoodSummary({
  records: [plan("p1"), linkedFood("f1", "p1", new Date(2026, 11, 23, 12))],
  weekOf: "2026-12-14", profileId: "owner", now: weekNow
});
assert.equal(futureSummary.completed.length, 0, "Future consumption never counts.");
const dupSummary = buildWeeklyFoodSummary({
  records: [plan("p1"), plan("p1"), plan("p1-copy"), linkedFood("f1", "p1", new Date(2026, 11, 18, 12)), linkedFood("f1", "p1", new Date(2026, 11, 18, 12))],
  weekOf: "2026-12-14", profileId: "owner", now: weekNow
});
assert.equal(dupSummary.plans.length, 1, "Duplicate plan ids/slots count once.");
assert.equal(dupSummary.completed.length, 1);
assert.equal(dupSummary.percent, 100);
assert.equal(dupSummary.pending, 0);

// 6. Daily review: food-flow meals (beverage once, plannedMealId dedupe, id
// dedupe) and impossible values treated as missing/invalid.
const reviewNow = new Date(2026, 11, 18, 18, 0, 0);
const beverage = {
  id: "bev", profileId: "p1", kind: "hidratacion", createdAt: new Date(2026, 11, 18, 11).toISOString(),
  data: { amount: 350, nutritionEstimate: { status: "calculated", calories: 140, protein: 0, carbs: 35, fat: 0 } }
};
const plannedMeal = { id: "meal-1", profileId: "p1", kind: "nutricion", createdAt: new Date(2026, 11, 18, 13).toISOString(), data: { plannedMealId: "plan-1", calories: 500, protein: 30 } };
const review = buildDailyReview({
  records: [plannedMeal, { ...plannedMeal }, { ...plannedMeal, id: "meal-retry" }, beverage, { ...beverage }],
  profileId: "p1", date: "2026-12-18", now: reviewNow
});
assert.equal(review.nutrition.meals, 2, "Planned meal once plus the sweetened beverage once.");
assert.equal(review.nutrition.caloriesKnown, 640);
assert.equal(review.nutrition.estimatedEntries, 1, "The beverage estimate stays marked estimated.");
assert.equal(review.areas.find(area => area.id === "nutrition").status, "pending");
const pastReview = buildDailyReview({
  records: [{ ...beverage, id: "bev-old", createdAt: new Date(2026, 11, 17, 11).toISOString() }],
  profileId: "p1", date: "2026-12-17", now: reviewNow
});
assert.equal(pastReview.nutrition.meals, 1, "A past review day still includes that day's beverage.");
const impossible = buildDailyReview({
  records: [
    { id: "bad-meal", profileId: "p1", kind: "nutricion", createdAt: new Date(2026, 11, 18, 9).toISOString(), data: { calories: -200, protein: -5 } },
    { id: "bad-water", profileId: "p1", kind: "hidratacion", createdAt: new Date(2026, 11, 18, 10).toISOString(), data: { amount: -500 } },
    { id: "bad-sleep", profileId: "p1", kind: "sueno", createdAt: new Date(2026, 11, 18, 6).toISOString(), data: { hours: 30 } }
  ],
  profileId: "p1", date: "2026-12-18", now: reviewNow
});
assert.equal(impossible.nutrition.caloriesKnown, null, "Negative calories are invalid, not a negative total.");
assert.equal(impossible.nutrition.missingEntries, 1);
assert.equal(impossible.hydration.ml, null);
assert.equal(impossible.hydration.missingEntries, 1);
assert.equal(impossible.sleep.hours, null, "Sleep outside 0-24 h is invalid.");
for (const areaId of ["nutrition", "water", "sleep"]) {
  assert.equal(impossible.areas.find(area => area.id === areaId).status, "pending", `${areaId} must not be registered with impossible values.`);
}

// 7. Wellbeing trends: dedupe by id, lb→kg conversion, local days, and one
// sleep value per local day (the latest valid record of the day wins).
const trendsNow = new Date(2026, 11, 18, 12, 0, 0);
const trendRows = [
  { id: "n1", profileId: "a", kind: "nutricion", createdAt: new Date(2026, 11, 17, 23, 30).toISOString(), data: {} },
  { id: "n1", profileId: "a", kind: "nutricion", createdAt: new Date(2026, 11, 17, 23, 30).toISOString(), data: {} },
  { id: "n2", profileId: "a", kind: "nutricion", createdAt: new Date(2026, 11, 18, 0, 30).toISOString(), data: {} },
  { id: "s-old", profileId: "a", kind: "sueno", createdAt: new Date(2026, 11, 10, 7).toISOString(), data: { hours: 6 } },
  { id: "s1", profileId: "a", kind: "sueno", createdAt: new Date(2026, 11, 16, 7).toISOString(), data: { hours: 7 } },
  { id: "s2", profileId: "a", kind: "sueno", createdAt: new Date(2026, 11, 17, 6).toISOString(), data: { hours: 6 } },
  { id: "s3", profileId: "a", kind: "sueno", createdAt: new Date(2026, 11, 17, 22).toISOString(), data: { hours: 8 } },
  { id: "w1", profileId: "a", kind: "progreso", createdAt: new Date(2026, 11, 16, 8).toISOString(), data: { measure: "Peso", value: 80, unit: "kg" } },
  { id: "w2", profileId: "a", kind: "progreso", createdAt: new Date(2026, 11, 17, 8).toISOString(), data: { measure: "Peso", value: 176, unit: "lb" } },
  { id: "w3", profileId: "a", kind: "progreso", createdAt: new Date(2026, 11, 18, 8).toISOString(), data: { measure: "Peso", value: 12, unit: "stone" } }
];
const trends = buildWellbeingTrends({ records: trendRows, profileId: "a", now: trendsNow, windowDays: 7 });
const nutritionTrend = trends.metrics.find(metric => metric.id === "nutrition");
assert.equal(nutritionTrend.currentCount, 2, "Duplicate record ids count once.");
assert.equal(nutritionTrend.currentDays, 2, "Days are local calendar days.");
const sleepTrend = trends.metrics.find(metric => metric.id === "sleep");
assert.equal(sleepTrend.currentAverageHours, 7.5, "Same-day sleep: latest record wins, no two false nights.");
assert.equal(sleepTrend.currentValidValues, 2);
assert.equal(sleepTrend.averageDeltaHours, 1.5);
assert.equal(trends.weight.currentCount, 2, "Unknown weight units are excluded.");
assert.equal(trends.weight.last.value, 79.8, "176 lb converts to kg explicitly.");
assert.equal(trends.weight.change, -0.2, "176 lb after 80 kg is not a +96 kg change.");

// 8. Accented unit «porción» is accepted and normalized.
const portionValidation = validateFoodEquivalence({ foodName: "Arroz", unit: "porción", gramsPerUnit: 150, confirmed: true });
assert.equal(portionValidation.ok, true);
assert.equal(portionValidation.value.unit, "porcion");
const portionResolved = resolveFoodQuantityToGrams({
  foodName: "Arroz", quantity: 2, unit: "Porción",
  equivalences: [{ id: "eq-rice", data: { foodKey: "arroz", unit: "porción", gramsPerUnit: 150, confirmed: true } }]
});
assert.equal(portionResolved.ok, true);
assert.equal(portionResolved.grams, 300);

// 9. Text-form snapshot ingredients are flagged, expiry is respected in the
// audit, and partial totals are marked incomplete.
const textNeeds = analyzeWeeklyMenuNeeds({
  plans: [{ data: { recipeId: "text", servings: 1, recipeSnapshot: { name: "Guiso familiar", servings: 1, ingredients: "Pollo y arroz\nLimón al gusto" } } }],
  recipes: [], inventory: []
});
assert.ok(textNeeds.length >= 2, "Text ingredients must not return a reassuring [].");
assert.ok(textNeeds.every(item => item.status === "needs_recipe_quantity" && item.needsRecipeQuantity));
const stringArrayNeeds = analyzeWeeklyMenuNeeds({
  plans: [{ data: { recipeId: "text2", servings: 1, recipeSnapshot: { name: "Sopa", servings: 1, ingredients: ["100 g de pollo"] } } }],
  recipes: [], inventory: []
});
assert.equal(stringArrayNeeds.length, 1);
assert.equal(stringArrayNeeds[0].status, "needs_recipe_quantity");

const auditRecipe = { id: "audit", data: { servings: 1, ingredients: [{ name: "Pollo", grams: 200 }] } };
const expiredAudit = auditWeeklyInventory({
  plans: [{ data: { recipeId: "audit", servings: 1 } }], recipes: [auditRecipe],
  inventory: [stock("Pollo", 500, "g", { expiry: "2000-01-01" })]
});
assert.equal(expiredAudit[0].available, 0, "Expired stock does not cover the audit.");
assert.equal(expiredAudit[0].missing, 200);
const unknownExpiryAudit = auditWeeklyInventory({
  plans: [{ data: { recipeId: "audit", servings: 1 } }], recipes: [auditRecipe],
  inventory: [stock("Pollo", 500, "g", { expiry: "2026-99-99" })]
});
assert.equal(unknownExpiryAudit[0].available, 0);
assert.equal(unknownExpiryAudit[0].incomplete, true);
assert.equal(unknownExpiryAudit[0].hasUnknownQuantity, true);
const textAudit = auditWeeklyInventory({
  plans: [{ data: { recipeId: "text-audit", servings: 1 } }],
  recipes: [{ id: "text-audit", data: { servings: 1, ingredients: "Pollo, arroz" } }],
  inventory: []
});
assert.ok(textAudit.length >= 2 && textAudit.every(item => item.incomplete && item.needsRecipeQuantity));

const partialTotals = calculateRecipeTotals([
  { grams: 100, calories: 100, protein: 10, carbs: 0, fat: 0, cost: 5 },
  { grams: null, calories: 50, protein: 5, carbs: 0, fat: 0, cost: 2 }
], 1);
assert.equal(partialTotals.incomplete, true, "A partial total must not be presented as complete.");
assert.equal(partialTotals.complete, false);
assert.equal(partialTotals.ingredientCount, 1);
const negativeTotals = calculateRecipeTotals([{ grams: 100, calories: -100, protein: 10, carbs: 0, fat: 0, cost: 5 }], 1);
assert.equal(negativeTotals.totals.calories, null);
assert.equal(negativeTotals.incomplete, true);

console.log("NIÚMI módulos menús/estadísticas (contraejemplos sección 4): PASS");
