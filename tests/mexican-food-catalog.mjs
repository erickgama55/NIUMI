import assert from "node:assert/strict";
import { MEXICAN_FOOD_CATALOG, MEXICAN_FOOD_CATALOG_VERSION, searchMexicanFoodCatalog, createPersonalFoodDraft } from "../mexican-food-catalog.mjs";

assert.equal(MEXICAN_FOOD_CATALOG_VERSION, "1.0.0");
assert.ok(MEXICAN_FOOD_CATALOG.length >= 25);
assert.equal(searchMexicanFoodCatalog("tortilla")[0].id, "maiz-tortilla");
assert.ok(searchMexicanFoodCatalog("frijol").length >= 2);
assert.equal(searchMexicanFoodCatalog("", {category:"Verduras"}).every(food => food.category === "Verduras"), true);
assert.equal(searchMexicanFoodCatalog("no existe").length, 0);
const draft = createPersonalFoodDraft("nopal");
assert.equal(draft.food, "Nopal");
assert.equal(draft.calories, "");
assert.equal(draft.protein, "");
assert.equal(draft.nutritionStatus, "pending_verification");
assert.equal(draft.source, "", "The name index must not fabricate a nutrition source.");
assert.throws(() => createPersonalFoodDraft("missing"), /no encontrado/);
console.log("NIÚMI offline Mexican food index: PASS");
