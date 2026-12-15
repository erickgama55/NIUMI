import assert from "node:assert/strict";
import { calculateNutritionTargets } from "../nutrition-engine.mjs";

const base = { age: 33, height: 170, weight: 99, sex: "male", activity: 1.2, goal: "loss" };
const loss = calculateNutritionTargets(base);
assert.equal(loss.ok, true);
assert.equal(loss.target.adjustmentPercent, -10);
assert.ok(loss.target.calories > 1200, "No fixed 1,200 kcal floor is applied to normal adult scenarios.");
assert.ok(loss.target.protein < Math.round(99 * 1.8), "Protein is not calculated as a fixed multiplier of total body weight.");
assert.ok(loss.target.referenceWeight < 99);
assert.ok(loss.target.carbs >= 0);
assert.ok(loss.target.fat > 0);

const maintenance = calculateNutritionTargets({ ...base, goal: "maintain" });
assert.equal(maintenance.target.calories, maintenance.target.maintenance);
const gain = calculateNutritionTargets({ ...base, goal: "gain" });
assert.equal(gain.target.adjustmentPercent, 5);
const unknownSex = calculateNutritionTargets({ ...base, sex: "unknown" });
assert.ok(unknownSex.target.warnings.some(x => x.includes("promedio")));
assert.equal(calculateNutritionTargets({ ...base, age: 17 }).code, "AGE_OUT_OF_RANGE");
assert.equal(calculateNutritionTargets({ ...base, activity: 1.3 }).code, "ACTIVITY_INVALID");
assert.equal(calculateNutritionTargets({ ...base, goal: "loss", height: 180, weight: 50 }).code, "PROFESSIONAL_REVIEW_REQUIRED");
assert.equal(calculateNutritionTargets({ ...base, safety: { pregnancy: true } }).code, "PROFESSIONAL_REVIEW_REQUIRED");
console.log("PASS: adaptive energy targets, adjusted reference-weight macros, adult validation, and safety review.");
