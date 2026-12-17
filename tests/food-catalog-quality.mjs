import assert from "node:assert/strict";
import { auditFoodCatalog, normalizeFoodCatalogName, parseFoodReferencePortion } from "../food-catalog-quality.mjs";

assert.equal(normalizeFoodCatalogName("  Pechúga   de POLLO "), "pechuga de pollo");
assert.deepEqual(parseFoodReferencePortion("100 g").massGrams, 100);
assert.equal(parseFoodReferencePortion("0.5 kg").massGrams, 500);
assert.equal(parseFoodReferencePortion("250 ml").volumeMl, 250);
assert.equal(parseFoodReferencePortion("1 taza").measurable, false);
assert.equal(parseFoodReferencePortion("").reason, "missing_portion");
assert.equal(parseFoodReferencePortion("0 g").reason, "invalid_portion_amount");

const records = [
  { id: "a", kind: "alimentos", data: { food: "Pechuga de pollo", brand: "Marca A", state: "Cocido", portion: "100 g", calories: "165", protein: "31", carbs: "0", fat: "3.6", source: "Etiqueta del empaque", sourceType: "label" } },
  { id: "b", kind: "alimentos", data: { food: "  PECHUGA DE POLLO ", brand: "Marca A", state: "Cocido", portion: "100 g", calories: "165", protein: "31", carbs: "0", fat: "3.6", source: "Etiqueta", sourceType: "label" } },
  { id: "c", kind: "alimentos", data: { food: "Pechuga de pollo", brand: "Marca B", state: "Cocido", portion: "1 porción", calories: "165", protein: "", carbs: "-1", fat: "Infinity", source: "" } },
  { id: "d", kind: "nutricion", data: { food: "Pechuga de pollo" } }
];
const report = auditFoodCatalog(records);
assert.equal(report.total, 3);
assert.equal(report.possibleDuplicateGroups, 1, "Only matching normalized name, brand and preparation should be grouped as probable duplicates.");
assert.deepEqual(report.possibleDuplicates[0].foodIds, ["a", "b"]);
const incomplete = report.foods.find(food => food.id === "c");
assert.equal(incomplete.completeMacros, false);
assert.ok(incomplete.issues.some(issue => issue.code === "PORTION_AMBIGUOUS"));
assert.ok(incomplete.issues.some(issue => issue.code === "NUTRIENT_MISSING" && issue.field === "protein"));
assert.ok(incomplete.issues.some(issue => issue.code === "NUTRIENT_NEGATIVE" && issue.field === "carbs"));
assert.ok(incomplete.issues.some(issue => issue.code === "NUTRIENT_NOT_FINITE" && issue.field === "fat"));
assert.ok(incomplete.issues.some(issue => issue.code === "SOURCE_MISSING"));
assert.equal(report.foods.find(food => food.id === "a").completeMacros, true);
assert.equal(report.foods.find(food => food.id === "a").sourceType, "label");
assert.equal(incomplete.sourceType, null, "A free-text source must not be assigned a fabricated source category.");
assert.equal(records.length, 4, "Audit must not mutate or delete source records.");
console.log("NIÚMI food catalog quality: PASS");
