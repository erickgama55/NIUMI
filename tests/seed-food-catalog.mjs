import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseNaturalFoodDescription } from "../natural-food-parser.mjs";
import { foodIdentityMatches, foodIdentityMatchesForSelection, findCompatibleFoodCatalogEntries } from "../food-identity.mjs";
import { SEED_FOOD_CATALOG, compatibleCatalogEntriesWithSeedFallback, createPersonalFoodDataFromSeed, isSeedGenericEntry, searchSeedFoodCatalog } from "../seed-food-catalog.mjs";
import { calculateNaturalFoodNutrition } from "../natural-food-nutrition.mjs";
import { createMealNutritionCalculation, attachMealNutritionCalculation } from "../meal-nutrition-integration.mjs";
import { createFoodCatalogMemory, resolveFoodCatalogMemory, saveFoodCatalogMemory } from "../food-catalog-memory.mjs";

// Alias: nombre compuesto y subtipo resuelven; parecidos no.
assert.equal(foodIdentityMatches({ foodId: "quesillo", foodName: "Quesillo" }, { food: "Quesillo / queso Oaxaca" }), true);
assert.equal(foodIdentityMatches({ foodId: "quesillo", foodName: "Quesillo" }, { food: "Queso Oaxaca" }), true);
assert.equal(foodIdentityMatches({ foodId: "quesillo", foodName: "Quesillo" }, { food: "Queso fresco" }), false);
assert.equal(foodIdentityMatches({ foodId: "sausage", foodName: "Salchicha", brand: "FUD" }, { food: "Salchicha de pavo", brand: "FUD" }), true);
assert.equal(foodIdentityMatches({ foodId: "egg", foodName: "Huevo" }, { food: "Huevo de chocolate" }), false);
assert.equal(foodIdentityMatches({ foodId: "tomato", foodName: "Jitomate" }, { food: "Tomate rojo" }), true);

// La semilla es genérica, sin marca, con fuente declarada y por 100 g.
assert.ok(SEED_FOOD_CATALOG.length >= 24);
for (const entry of SEED_FOOD_CATALOG) {
  assert.equal(isSeedGenericEntry(entry), true);
  assert.equal(entry.data.brand, "");
  assert.equal(entry.data.portion, "100 g");
  assert.match(entry.data.source, /genérico aproximado/);
  for (const key of ["calories", "protein", "carbs", "fat"]) assert.ok(Number.isFinite(entry.data[key]) && entry.data[key] >= 0);
}
assert.ok(searchSeedFoodCatalog("queso oaxaca").some(entry => entry.id === "seed-quesillo"));
assert.ok(searchSeedFoodCatalog("tomate rojo").some(entry => entry.id === "seed-tomato-raw"));

// Usuario nuevo sin catálogo personal: el omelette encuentra respaldo
// semilla en los 4 ingredientes, sin preselección ni cantidades inventadas.
const description = "omelette de dos huevos, salchicha, quesillo y jitomate";
const parsed = parseNaturalFoodDescription(description);
const ingredients = parsed.items.filter(item => item.id !== "beverage");
assert.deepEqual(ingredients.map(item => item.id), ["egg", "sausage", "quesillo", "tomato"]);
assert.equal(ingredients[0].quantity, 2);
for (const item of ingredients.slice(1)) assert.equal(item.quantityStatus, "unknown");

const personalCatalog = [];
const choices = ingredients.map(item => {
  const compatible = compatibleCatalogEntriesWithSeedFallback(
    { foodId: item.id, foodName: item.name, preparation: item.identity.preparation }, personalCatalog);
  assert.ok(compatible.length >= 1, item.id + " sin respaldo semilla");
  assert.ok(compatible.every(entry => entry.catalogSource === "seed-generic"));
  return compatible[0];
});
assert.equal(choices[0].id, "seed-egg-cooked"); // omelette = cocido, no crudo

// Confirmar gramos a mano (nada inventado) y calcular con desglose.
const grams = [100, 45, 30, 50];
const nutrition = calculateNaturalFoodNutrition({
  catalog: SEED_FOOD_CATALOG,
  ingredients: choices.map((entry, index) => ({ foodId: entry.id, grams: grams[index] }))
});
assert.equal(nutrition.status, "calculated");
assert.equal(nutrition.items.length, 4);
assert.ok(nutrition.items.every(item => /genérico aproximado/.test(item.source)));
const expectedKcal = Math.round((155 + 196 * 0.45 + 320 * 0.3 + 18 * 0.5) * 100) / 100;
assert.equal(nutrition.totals.calories, expectedKcal);

const profileId = "perfil-nuevo";
const calculation = createMealNutritionCalculation({ profileId, description, nutrition });
const mealData = attachMealNutritionCalculation({ food: description, meal: "Desayuno" }, calculation, { profileId, description });
assert.equal(mealData.calories, expectedKcal);
assert.equal(mealData.nutritionCalculation.items.length, 4);
assert.equal(mealData.nutritionCalculation.items[1].catalogFoodId, "seed-sausage-turkey");

// Identidad sin resolver no se confirma en automático: la salchicha
// semilla se puede elegir explícitamente, pero no es identidad confirmada
// ni puede recordarse como marca; con marca escrita deja de coincidir.
const seedSausage = choices[1];
assert.equal(foodIdentityMatches({ foodId: "sausage", foodName: "Salchicha", preparation: "unspecified" }, seedSausage.data), false);
assert.equal(foodIdentityMatchesForSelection({ foodId: "sausage", foodName: "Salchicha", preparation: "unspecified" }, seedSausage.data), true);
assert.equal(foodIdentityMatchesForSelection({ foodId: "sausage", foodName: "Salchicha", brand: "FUD", preparation: "cooked" }, seedSausage.data), false);
assert.equal(createFoodCatalogMemory({
  profileId, foodIdentity: { foodId: "sausage", foodName: "Salchicha", preparation: "cooked" },
  catalogEntry: { id: seedSausage.id, data: seedSausage.data }
}).code, "IDENTITY_BRAND_UNRESOLVED");
assert.equal(createFoodCatalogMemory({
  profileId, foodIdentity: { foodId: "quesillo", foodName: "Quesillo", preparation: "unspecified" },
  catalogEntry: { id: "seed-quesillo", data: SEED_FOOD_CATALOG.find(e => e.id === "seed-quesillo").data }
}).code, "IDENTITY_PREPARATION_UNRESOLVED");

// Prioridad personal: con ficha propia compatible, la semilla no se ofrece.
const withPersonal = [
  { id: "mi-quesillo", data: { food: "Quesillo / queso Oaxaca", brand: "MiMarca", state: "Empacado", portion: "100 g", calories: 300, protein: 20, carbs: 2, fat: 22, source: "Etiqueta", sourceType: "label" } },
  { id: "mi-salchicha", data: { food: "Salchicha de pavo", brand: "FUD", state: "Cocido", portion: "100 g", calories: 210, protein: 14, carbs: 3, fat: 16, source: "Etiqueta", sourceType: "label" } }
];
const quesilloChoices = compatibleCatalogEntriesWithSeedFallback({ foodId: "quesillo", foodName: "Quesillo", preparation: "unspecified" }, withPersonal);
assert.deepEqual(quesilloChoices.map(entry => entry.id), ["mi-quesillo"]);
const sausageChoices = compatibleCatalogEntriesWithSeedFallback({ foodId: "sausage", foodName: "Salchicha", preparation: "unspecified" }, withPersonal);
assert.deepEqual(sausageChoices.map(entry => entry.id), ["mi-salchicha"]);
// Personal sin marca no desplaza a la semilla ni se ofrece como compatible.
const brandless = [{ id: "sin-marca", data: { food: "Salchicha", brand: "", state: "Cocido" } }];
assert.ok(compatibleCatalogEntriesWithSeedFallback({ foodId: "sausage", foodName: "Salchicha", preparation: "unspecified" }, brandless)
  .every(entry => entry.catalogSource === "seed-generic"));

// Materializar: ficha personal editable, sin marca inventada, origen claro.
const personalData = createPersonalFoodDataFromSeed("seed-egg-cooked");
assert.equal(personalData.brand, "");
assert.equal(personalData.generic, undefined);
assert.equal(personalData.seedFoodId, "seed-egg-cooked");
assert.match(personalData.notes, /semilla genérico/);
assert.equal(personalData.calories, 155);

// Memoria por perfil sobre la ficha materializada: se guarda y se resuelve
// solo en ese perfil; otro perfil no la ve.
const records = [{ id: "ficha-huevo", kind: "alimentos", profileId, data: personalData }];
const saved = await saveFoodCatalogMemory({
  profileId, getActiveProfileId: () => profileId,
  allRecords: async () => records,
  saveRecord: async record => { records.push(record); },
  foodIdentity: { foodId: "egg", foodName: "Huevo", preparation: "cooked" },
  catalogFoodId: "ficha-huevo"
});
assert.equal(saved.ok, true);
const catalogNow = records.filter(r => r.kind === "alimentos").map(r => ({ id: r.id, data: r.data }));
const memories = records.filter(r => r.kind === "equivalenciasAlimentos");
assert.equal(resolveFoodCatalogMemory({ profileId, foodIdentity: { foodId: "egg", foodName: "Huevo", preparation: "cooked", brand: "" }, memories, catalog: catalogNow }).status, "confirmed");
assert.equal(resolveFoodCatalogMemory({ profileId: "otro-perfil", foodIdentity: { foodId: "egg", foodName: "Huevo", preparation: "cooked", brand: "" }, memories, catalog: catalogNow }).status, "not_confirmed");

// La app ofrece el respaldo etiquetado y precachea el módulo semilla.
const appSource = readFileSync(new URL("../app.js", import.meta.url), "utf8");
assert.ok(appSource.includes("compatibleCatalogEntriesWithSeedFallback"));
assert.ok(appSource.includes("semilla genérica aprox. (editable)"));
assert.ok(appSource.includes("createPersonalFoodDataFromSeed"));
const swSource = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
assert.ok(swSource.includes("/seed-food-catalog.mjs"));

console.log("NIÚMI seed food catalog + aliases: PASS");
