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
assert.equal(incomplete.traceability, "missing");
const documented = auditFoodCatalog([{ id: "official", kind: "alimentos", data: { food: "Avena", portion: "40 g", calories: 150, protein: 5, carbs: 27, fat: 3, source: "Base oficial", sourceType: "official_database", sourceReference: "https://example.org/food/123", sourceDate: "2026-12-01" } }]).foods[0];
assert.equal(documented.traceability, "documented");
assert.equal(documented.per100g.calories, 375);
assert.equal(documented.nutritionBasis, "per-reference-mass");
assert.equal(documented.sourceReference, "https://example.org/food/123");
const needsReference = auditFoodCatalog([{ id: "import", kind: "alimentos", data: { food: "Arroz", portion: "100 g", calories: 130, protein: 2, carbs: 28, fat: 0.3, source: "Importación CSV", sourceType: "import" } }]).foods[0];
assert.equal(needsReference.traceability, "reference-needed");
assert.ok(needsReference.issues.some(issue => issue.code === "SOURCE_REFERENCE_MISSING"));
const volume = auditFoodCatalog([{ id: "milk", kind: "alimentos", data: { food: "Leche", portion: "250 ml", calories: 150, protein: 8, carbs: 12, fat: 8, source: "Etiqueta", sourceType: "label" } }]).foods[0];
assert.equal(volume.per100g, null);
assert.equal(volume.per100ml.calories, 60);
assert.equal(volume.nutritionBasis, "per-reference-volume");
assert.equal(records.length, 4, "Audit must not mutate or delete source records.");
console.log("NIÚMI food catalog quality: PASS");
